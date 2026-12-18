import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Truck,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CreateDistributionModal } from '../../components/coordinator/CreateDistributionModal'
import { DistributionDetailModal } from '../../components/coordinator/DistributionDetailModal'
import { MetricCard } from '../../components/dashboard/MetricCard'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { distributionService } from '../../services/distributionService'
import type { EligibleRecommendationEntry } from '../../services/distributionService'
import { inventoryService } from '../../services/inventoryService'
import type { Distribution, DistributionStatus } from '../../types/distribution'
import type { InventorySummary } from '../../types/inventory'
import { buildDistributionSummaryMetrics } from '../../utils/allocationLedger'
import {
  COVERAGE_STATUS_BADGE,
  COVERAGE_STATUS_LABEL,
  DISTRIBUTION_STATUS_BADGE,
  DISTRIBUTION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
} from '../../utils/coordinatorLabels'
import {
  DEFAULT_DISTRIBUTION_FILTERS,
  filterAndSortDistributions,
} from '../../utils/distributionFilters'
import type { DistributionFilterState } from '../../utils/distributionFilters'
import { formatDisplayDate, formatDisplayDateTime } from '../../utils/formatDate'

const STATUS_FILTER_OPTIONS: readonly DistributionStatus[] = [
  'allocated',
  'dispatched',
  'delivered',
  'cancelled',
]

interface LoadedDistributionWorkspace {
  distributions: Distribution[]
  eligibleRecommendations: EligibleRecommendationEntry[]
  inventorySummary: InventorySummary
  lastRefreshedAt: string
}

export function DistributionsPage() {
  const filterIdPrefix = useId()

  const [workspace, setWorkspace] =
    useState<LoadedDistributionWorkspace | null>(null)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const [filters, setFilters] = useState<DistributionFilterState>(
    DEFAULT_DISTRIBUTION_FILTERS,
  )

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [preselectedRecId, setPreselectedRecId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [selectedDistId, setSelectedDistId] = useState<string | null>(null)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const inFlightRef = useRef(false)
  const sequenceRef = useRef(0)

  async function fetchWorkspaceSnapshot(): Promise<LoadedDistributionWorkspace> {
    const [distributions, eligibleRecommendations, inventorySummary] =
      await Promise.all([
        distributionService.getDistributions(),
        distributionService.getEligibleRecommendations(),
        inventoryService.getInventorySummary(),
      ])

    return {
      distributions,
      eligibleRecommendations,
      inventorySummary,
      lastRefreshedAt: new Date().toISOString(),
    }
  }

  useEffect(() => {
    mountedRef.current = true
    const currentSeq = ++sequenceRef.current
    inFlightRef.current = true

    Promise.all([
      distributionService.getDistributions(),
      distributionService.getEligibleRecommendations(),
      inventoryService.getInventorySummary(),
    ])
      .then(([distributions, eligibleRecommendations, inventorySummary]) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setWorkspace({
          distributions,
          eligibleRecommendations,
          inventorySummary,
          lastRefreshedAt: new Date().toISOString(),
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
            : 'Unable to load demonstration distributions and inventory ledger.',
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
    if (inFlightRef.current || isCreating || isUpdatingStatus) {
      return
    }

    inFlightRef.current = true
    const currentSeq = ++sequenceRef.current
    setIsRefreshing(true)

    try {
      const next = await fetchWorkspaceSnapshot()
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setWorkspace(next)
      setLoadError(null)
    } catch (error) {
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to refresh distributions from demonstration storage.',
      )
    } finally {
      inFlightRef.current = false
      if (mountedRef.current && currentSeq === sequenceRef.current) {
        setIsInitialLoading(false)
        setIsRefreshing(false)
      }
    }
  }

  async function handleCreateDistribution(
    recommendationId: string,
    coordinatorNotes?: string,
  ) {
    if (isCreating) {
      return
    }

    setIsCreating(true)
    setCreateError(null)
    setActionSuccess(null)

    try {
      const created = await distributionService.createDistribution({
        recommendation_id: recommendationId,
        coordinator_notes: coordinatorNotes,
      })
      const next = await fetchWorkspaceSnapshot()
      if (!mountedRef.current) {
        return
      }
      setWorkspace(next)
      setCreateModalOpen(false)
      setPreselectedRecId(null)
      setActionSuccess(
        `Distribution ${created.id} created with status Allocated (${created.total_allocated_units} units assigned to ${created.requester_name}).`,
      )
    } catch (error) {
      if (!mountedRef.current) {
        return
      }
      setCreateError(
        error instanceof Error
          ? error.message
          : 'Unable to allocate resources for this recommendation.',
      )
    } finally {
      if (mountedRef.current) {
        setIsCreating(false)
      }
    }
  }

  async function handleUpdateStatus(
    id: string,
    nextStatus: DistributionStatus,
    notes?: string,
  ) {
    if (isUpdatingStatus) {
      return
    }

    setIsUpdatingStatus(true)
    setUpdateError(null)
    setUpdateSuccess(null)

    try {
      const updated = await distributionService.updateDistributionStatus(
        id,
        nextStatus,
        notes,
      )
      const next = await fetchWorkspaceSnapshot()
      if (!mountedRef.current) {
        return
      }
      setWorkspace(next)
      setUpdateSuccess(
        `Distribution ${updated.id} updated to ${DISTRIBUTION_STATUS_LABEL[updated.status]}.`,
      )
    } catch (error) {
      if (!mountedRef.current) {
        return
      }
      setUpdateError(
        error instanceof Error
          ? error.message
          : 'Unable to update distribution status.',
      )
    } finally {
      if (mountedRef.current) {
        setIsUpdatingStatus(false)
      }
    }
  }

  const summaryMetrics = useMemo(
    () => buildDistributionSummaryMetrics(workspace?.distributions ?? []),
    [workspace],
  )

  const eligibleOnly = useMemo(
    () =>
      (workspace?.eligibleRecommendations ?? []).filter(
        (entry) => entry.isEligible,
      ),
    [workspace],
  )

  const deferredAccepted = useMemo(
    () =>
      (workspace?.eligibleRecommendations ?? []).filter(
        (entry) => !entry.isEligible,
      ),
    [workspace],
  )

  const filteredDistributions = useMemo(() => {
    if (!workspace) {
      return []
    }
    return filterAndSortDistributions(workspace.distributions, filters)
  }, [workspace, filters])

  const selectedDistribution = useMemo(() => {
    if (!workspace || !selectedDistId) {
      return null
    }
    return (
      workspace.distributions.find((dist) => dist.id === selectedDistId) ?? null
    )
  }, [workspace, selectedDistId])

  const hasActiveFilters =
    filters.search.trim().length > 0 || filters.status !== 'all'

  return (
    <div className="space-y-6">
      {/* Header */}
      <section
        aria-labelledby="distributions-heading"
        className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Local Demo • Allocation Ledger</Badge>
            {workspace ? (
              <span className="text-xs text-muted">
                Last refreshed:{' '}
                <time dateTime={workspace.lastRefreshedAt}>
                  {formatDisplayDateTime(workspace.lastRefreshedAt)}
                </time>
              </span>
            ) : null}
          </div>

          <h1
            id="distributions-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Resource Allocation &amp; Distribution Tracking
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-muted">
            Allocate verified inventory from fully matched, human-accepted
            recommendations and track local demonstration distributions from
            allocation through dispatch and delivery confirmation.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 lg:shrink-0">
          <Button
            variant="primary"
            disabled={isInitialLoading || !workspace || eligibleOnly.length === 0}
            onClick={() => {
              setCreateError(null)
              setPreselectedRecId(eligibleOnly[0]?.recommendation.id ?? null)
              setCreateModalOpen(true)
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Distribution</span>
          </Button>
          <Button
            variant="outline"
            disabled={isInitialLoading || isRefreshing}
            aria-busy={isInitialLoading || isRefreshing}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Data'}</span>
          </Button>
        </div>
      </section>

      {/* Initial loading */}
      {isInitialLoading && !workspace ? (
        <Card
          tone="surface"
          padding="lg"
          role="status"
          aria-live="polite"
          className="text-center"
        >
          <p className="text-sm font-semibold text-navy">
            Loading allocation ledger and distributions...
          </p>
        </Card>
      ) : null}

      {/* Initial load error (including fail-closed corrupt ledger) */}
      {!isInitialLoading && !workspace && loadError ? (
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
                  Unable to load distribution ledger
                </h2>
                <p className="text-sm text-slate-700">{loadError}</p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleRefresh()}
            >
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Refresh failure retaining previous data */}
      {workspace && loadError ? (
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
                Refresh failed — displaying previously loaded ledger. {loadError}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
            >
              Retry Refresh
            </Button>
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

      {workspace ? (
        <>
          {/* Summary KPI Cards */}
          <section aria-label="Distribution summary metrics">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <MetricCard
                label="Total Distributions"
                value={summaryMetrics.total_distributions}
                helperText="All demonstration allocation records in ledger."
                icon={Package}
                accent="navy"
              />
              <MetricCard
                label="Allocated (Awaiting Dispatch)"
                value={summaryMetrics.allocated_distributions}
                helperText={`${summaryMetrics.allocated_units.toLocaleString()} units currently reserved for dispatch.`}
                icon={ClipboardCheck}
                accent="orange"
              />
              <MetricCard
                label="Dispatched"
                value={summaryMetrics.dispatched_distributions}
                helperText={`${summaryMetrics.dispatched_units.toLocaleString()} units currently in transit.`}
                icon={Truck}
                accent="navy"
              />
              <MetricCard
                label="Delivered"
                value={summaryMetrics.delivered_distributions}
                helperText="Completed demonstration handoffs."
                icon={CheckCircle2}
                accent="emerald"
              />
              <MetricCard
                label="Cancelled (Pre-Dispatch)"
                value={summaryMetrics.cancelled_distributions}
                helperText="Cancelled allocations whose units were released."
                icon={XCircle}
                accent="danger"
              />
              <MetricCard
                label="Delivered Resource Units"
                value={summaryMetrics.delivered_units}
                helperText={`${workspace.inventorySummary.totals.totalVerifiedAvailableUnits.toLocaleString()} verified units remain unallocated.`}
                icon={PackageCheck}
                accent="emerald"
              />
            </div>
          </section>

          {/* Eligible Accepted Recommendations */}
          <section
            aria-labelledby="eligible-recommendations-heading"
            className="space-y-3"
          >
            <Card tone="surface" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="eligible-recommendations-heading"
                    className="text-base font-semibold text-navy sm:text-lg"
                  >
                    Eligible Accepted Recommendations
                  </h2>
                  <p className="text-xs text-muted sm:text-sm">
                    Only non-stale, human-accepted, 100% fully matched
                    recommendations for approved requests can create
                    distributions. Partial fulfillment is deferred in this MVP.
                  </p>
                </div>
                <Badge variant="info">{eligibleOnly.length} Eligible</Badge>
              </div>

              {eligibleOnly.length === 0 ? (
                <div className="rounded-control border border-dashed border-border bg-dashboard px-4 py-5 text-sm text-muted">
                  No eligible accepted recommendations are currently awaiting
                  allocation.{' '}
                  <Link
                    to="/coordinator/ai-recommendations"
                    className="font-semibold text-primary-hover underline-offset-2 hover:underline"
                  >
                    Review recommendations
                  </Link>{' '}
                  to accept a fully matched plan.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {eligibleOnly.map(({ recommendation }) => (
                    <div
                      key={recommendation.id}
                      className="flex flex-col justify-between gap-3 rounded-control border border-orange-200 bg-cream/60 p-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-navy">
                            {recommendation.requester_name}
                          </p>
                          <Badge
                            variant={
                              COVERAGE_STATUS_BADGE[
                                recommendation.coverage_status
                              ]
                            }
                          >
                            {
                              COVERAGE_STATUS_LABEL[
                                recommendation.coverage_status
                              ]
                            }{' '}
                            ({recommendation.coverage_percentage}%)
                          </Badge>
                        </div>
                        <p className="break-all font-mono text-xs text-muted">
                          Rec: {recommendation.id} • Req:{' '}
                          {recommendation.request_id}
                        </p>
                        <p className="text-xs text-slate-700">
                          {recommendation.item_matches
                            .map(
                              (item) =>
                                `${ITEM_LABEL_BY_TYPE[item.item_type]} ×${item.matched_quantity}`,
                            )
                            .join(', ')}{' '}
                          ({recommendation.total_matched_units} total units)
                        </p>
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setCreateError(null)
                          setPreselectedRecId(recommendation.id)
                          setCreateModalOpen(true)
                        }}
                      >
                        Allocate Resources
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {deferredAccepted.length > 0 ? (
                <div className="space-y-2 border-t border-border pt-3">
                  <p className="text-xs font-semibold tracking-wider text-muted uppercase">
                    Accepted Recommendations Not Eligible for Allocation (
                    {deferredAccepted.length})
                  </p>
                  <ul className="space-y-1.5">
                    {deferredAccepted.map(({ recommendation, ineligibleReason }) => (
                      <li
                        key={recommendation.id}
                        className="flex flex-col justify-between gap-1 rounded-control border border-border bg-dashboard/60 px-3 py-2 text-xs sm:flex-row sm:items-center"
                      >
                        <span className="font-medium text-navy">
                          {recommendation.requester_name}{' '}
                          <span className="font-mono text-muted">
                            ({recommendation.id})
                          </span>
                        </span>
                        <span className="text-muted">{ineligibleReason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Card>
          </section>

          {/* Search & Filters */}
          <Card tone="surface" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-6">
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
                    placeholder="Distribution reference or requester name..."
                    className="w-full rounded-control border border-border bg-surface py-2 pr-3 pl-9 text-sm text-navy placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5 lg:col-span-4">
                <label
                  htmlFor={`${filterIdPrefix}-status`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Distribution Status
                </label>
                <select
                  id={`${filterIdPrefix}-status`}
                  value={filters.status}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: event.target.value as DistributionStatus | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All statuses</option>
                  {STATUS_FILTER_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {DISTRIBUTION_STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end lg:col-span-2">
                <Button
                  variant="outline"
                  size="md"
                  fullWidth
                  disabled={!hasActiveFilters}
                  onClick={() => setFilters(DEFAULT_DISTRIBUTION_FILTERS)}
                >
                  Clear Filters
                </Button>
              </div>
            </div>

            <div className="border-t border-border pt-3 text-xs font-medium text-muted">
              Showing{' '}
              <span className="font-semibold text-navy tabular-nums">
                {filteredDistributions.length}
              </span>{' '}
              of{' '}
              <span className="font-semibold text-navy tabular-nums">
                {workspace.distributions.length}
              </span>{' '}
              distributions (newest first)
            </div>
          </Card>

          {/* Distribution List */}
          {workspace.distributions.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <Info
                  className="h-6 w-6 text-primary-hover"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-navy">
                  No distributions created yet
                </h2>
                <p className="max-w-md text-sm text-muted">
                  Create a distribution from an eligible accepted recommendation
                  to allocate verified inventory and track dispatch and delivery.
                </p>
              </div>
            </Card>
          ) : filteredDistributions.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <h2 className="text-base font-semibold text-navy">
                  No distributions match your current search or filter
                </h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters(DEFAULT_DISTRIBUTION_FILTERS)}
                >
                  Clear Filters
                </Button>
              </div>
            </Card>
          ) : (
            <Card tone="surface" className="space-y-4">
              {/* Mobile cards */}
              <ul className="space-y-3 md:hidden">
                {filteredDistributions.map((dist) => (
                  <li
                    key={dist.id}
                    className="space-y-3 rounded-control border border-border bg-dashboard/60 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold break-words text-navy">
                          {dist.requester_name}
                        </p>
                        <p className="break-all font-mono text-[11px] text-muted">
                          {dist.id} • Req: {dist.request_id}
                        </p>
                      </div>
                      <Badge variant={DISTRIBUTION_STATUS_BADGE[dist.status]}>
                        {DISTRIBUTION_STATUS_LABEL[dist.status]}
                      </Badge>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-muted">Location</dt>
                        <dd className="font-medium text-navy">
                          {dist.locality}, {dist.city}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Allocated Units</dt>
                        <dd className="font-semibold text-navy tabular-nums">
                          {dist.total_allocated_units.toLocaleString()}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Created</dt>
                        <dd className="font-medium text-navy">
                          {formatDisplayDate(dist.created_at)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">People</dt>
                        <dd className="font-medium text-navy">
                          {dist.people_count}
                        </dd>
                      </div>
                    </dl>

                    <Button
                      variant="outline"
                      size="sm"
                      fullWidth
                      onClick={() => {
                        setUpdateError(null)
                        setUpdateSuccess(null)
                        setSelectedDistId(dist.id)
                      }}
                    >
                      View Details &amp; Actions
                    </Button>
                  </li>
                ))}
              </ul>

              {/* Desktop table */}
              <div className="hidden md:block">
                <table className="w-full table-fixed border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold tracking-wide text-muted uppercase">
                      <th className="w-[17%] py-2.5 pr-3">Distribution Ref</th>
                      <th className="w-[19%] py-2.5 pr-3">Requester</th>
                      <th className="w-[16%] py-2.5 pr-3">Location</th>
                      <th className="w-[16%] py-2.5 pr-3">Linked Refs</th>
                      <th className="w-[10%] py-2.5 pr-3">Units</th>
                      <th className="w-[11%] py-2.5 pr-3">Status</th>
                      <th className="w-[11%] py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredDistributions.map((dist) => (
                      <tr key={dist.id} className="align-top">
                        <td className="py-3 pr-3">
                          <p className="font-mono text-xs break-all text-navy">
                            {dist.id}
                          </p>
                          <p className="mt-1 text-[11px] text-muted">
                            {formatDisplayDate(dist.created_at)}
                          </p>
                        </td>
                        <td className="py-3 pr-3 font-medium break-words text-navy">
                          {dist.requester_name}
                        </td>
                        <td className="py-3 pr-3 break-words text-slate-700">
                          {dist.locality}, {dist.city}
                        </td>
                        <td className="py-3 pr-3 font-mono text-[11px] break-all text-muted">
                          <p>Req: {dist.request_id}</p>
                          <p>Rec: {dist.recommendation_id}</p>
                        </td>
                        <td className="py-3 pr-3 font-semibold text-navy tabular-nums">
                          {dist.total_allocated_units.toLocaleString()}
                        </td>
                        <td className="py-3 pr-3">
                          <Badge variant={DISTRIBUTION_STATUS_BADGE[dist.status]}>
                            {DISTRIBUTION_STATUS_LABEL[dist.status]}
                          </Badge>
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setUpdateError(null)
                              setUpdateSuccess(null)
                              setSelectedDistId(dist.id)
                            }}
                          >
                            Details
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      ) : null}

      {workspace ? (
        <CreateDistributionModal
          open={createModalOpen}
          eligibleEntries={workspace.eligibleRecommendations}
          initialRecommendationId={preselectedRecId}
          inventorySummary={workspace.inventorySummary}
          isCreating={isCreating}
          createError={createError}
          onClose={() => {
            setCreateModalOpen(false)
            setCreateError(null)
          }}
          onCreateDistribution={handleCreateDistribution}
        />
      ) : null}

      <DistributionDetailModal
        distribution={selectedDistribution}
        isUpdating={isUpdatingStatus}
        updateError={updateError}
        updateSuccess={updateSuccess}
        onClose={() => {
          setSelectedDistId(null)
          setUpdateError(null)
        }}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  )
}
